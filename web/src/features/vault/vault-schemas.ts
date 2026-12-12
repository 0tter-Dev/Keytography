import type { TFunction } from 'i18next'
import { z } from 'zod'
import type { EntryInput, GeneratorRequest } from './vault-api'

export type FieldRow = { name: string; value: string }
export type EntryFormValues = {
  title: string
  login: string
  password: string
  fields: FieldRow[]
}

/**
 * Espelha as regras da API (título obrigatório) e acrescenta as da interface: senha não vazia (a API
 * aceita vazia) e nomes de campo adicional obrigatórios e únicos (o servidor guarda um dicionário:
 * nomes repetidos colapsariam em silêncio).
 */
export function entrySchema(t: TFunction) {
  return z
    .object({
      title: z.string().trim().min(1, t('vault.form.validation.titleRequired')),
      login: z.string(),
      password: z.string().min(1, t('vault.form.validation.passwordRequired')),
      fields: z.array(
        z.object({
          name: z.string().trim().min(1, t('vault.form.validation.fieldNameRequired')),
          value: z.string(),
        }),
      ),
    })
    .superRefine((values, context) => {
      const seen = new Set<string>()
      values.fields.forEach((field, index) => {
        const name = field.name // já aparado pelo schema de cada campo
        if (name !== '' && seen.has(name)) {
          context.addIssue({
            code: 'custom',
            path: ['fields', index, 'name'],
            message: t('vault.form.validation.fieldNameDuplicate'),
          })
        }
        seen.add(name)
      })
    })
}

/** O `PUT` substitui a entrada inteira: sem campos adicionais vai `null`, e o login vazio vira `null`. */
export function toEntryInput(values: EntryFormValues): EntryInput {
  const fields = values.fields.filter((field) => field.name.trim() !== '')
  return {
    title: values.title.trim(),
    login: values.login.trim() === '' ? null : values.login.trim(),
    password: values.password,
    additionalFields:
      fields.length === 0
        ? null
        : Object.fromEntries(fields.map((field) => [field.name.trim(), field.value])),
  }
}

export type GeneratorFormValues = {
  length: string
  minimumScore: string
  includeSymbols: boolean
  excludeAmbiguousCharacters: boolean
}

export const GENERATOR_DEFAULTS: GeneratorFormValues = {
  length: '20',
  minimumScore: '',
  includeSymbols: true,
  excludeAmbiguousCharacters: false,
}

/** Só dígitos (sem sinal, decimal nem expoente) e dentro dos limites que a API aceita. */
const isIntegerIn = (value: string, min: number, max: number) =>
  /^\d+$/.test(value) && Number(value) >= min && Number(value) <= max

/**
 * Parâmetros do gerador, com os mesmos limites da API. Os números são campos de texto: um campo
 * `number` devolve vazio para o que não entende, e a nota mínima vazia valeria o padrão em silêncio.
 */
export function generatorSchema(t: TFunction) {
  return z.object({
    length: z
      .string()
      .trim()
      .refine((value) => isIntegerIn(value, 1, 128), t('vault.generator.validation.length')),
    minimumScore: z
      .string()
      .trim()
      .refine(
        (value) => value === '' || isIntegerIn(value, 0, 100),
        t('vault.generator.validation.minimumScore'),
      ),
    includeSymbols: z.boolean(),
    excludeAmbiguousCharacters: z.boolean(),
  })
}

/** Nota mínima em branco vai `null` (a API usa 70); `0` é um valor e vai como 0. */
export function toGeneratorRequest(values: GeneratorFormValues): GeneratorRequest {
  return {
    length: Number(values.length),
    minimumScore: values.minimumScore === '' ? null : Number(values.minimumScore),
    includeSymbols: values.includeSymbols,
    excludeAmbiguousCharacters: values.excludeAmbiguousCharacters,
  }
}
