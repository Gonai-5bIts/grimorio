/** Guarda uma preferência deste aparelho. O navegador pode recusar (sem espaço, modo privado): aí ela vale só agora, sem derrubar a tela. */
export function remember(key: string, value: string) {
  try { localStorage.setItem(key, value); } catch { /* vale só agora */ }
}
