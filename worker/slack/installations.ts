/**
 * Onde fica o token do bot de cada workspace do Slack.
 *
 * Por enquanto o app vale para um workspace só, e o token é o segredo `SLACK_BOT_TOKEN`.
 * Na distribuição pública, a instalação ("Adicionar ao Slack") grava um token por
 * workspace numa tabela, e o aviso de que o app foi removido apaga o token. Quando isso
 * chegar, só esta função muda: quem chama já passa o workspace.
 */
export async function botToken(env: Env, _team: string): Promise<string | null> {
  return (env as { SLACK_BOT_TOKEN?: string }).SLACK_BOT_TOKEN || null
}
