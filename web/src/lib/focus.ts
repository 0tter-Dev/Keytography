/**
 * Se o foco já está em algum elemento da página (não no `body`). Quem devolve o foco por padrão ao
 * fechar um diálogo ou uma gaveta consulta isto: se a tela já o levou a outro lugar (por exemplo, o
 * conteúdo da tela nova, depois de uma navegação), devolvê-lo ao botão de origem o tiraria de lá.
 */
export function focusAlreadyMoved(): boolean {
  const active = document.activeElement
  return active !== null && active !== document.body && active !== document.documentElement
}
