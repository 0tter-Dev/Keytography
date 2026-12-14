/** O `id` de conta e de entrada é um GUID; o que não tem esse formato nem chega a ser enviado. */
const ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export const isId = (value: string): boolean => ID_PATTERN.test(value)
