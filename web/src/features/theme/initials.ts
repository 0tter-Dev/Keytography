/** Trecho sem nada visível: espaços, controles e caracteres de largura zero. */
const INVISIBLE = /^[\s\p{Cc}\p{Cf}\p{Default_Ignorable_Code_Point}]*$/u

/**
 * Os dois primeiros caracteres visíveis do login, em maiúsculas. Conta grafemas, e não unidades de
 * código, para não partir um emoji ou uma letra com acento combinante.
 */
export function initialsOf(login: string): string {
  return Array.from(new Intl.Segmenter().segment(login), ({ segment }) => segment)
    .filter((grapheme) => !INVISIBLE.test(grapheme))
    .slice(0, 2)
    .join('')
    .toLocaleUpperCase('pt-BR')
}
