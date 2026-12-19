// Aplica o tema escolhido (claro ou escuro) antes da primeira pintura, para a tela não
// piscar no tema do sistema. Sem escolha guardada, vale o do sistema. O resto da lógica
// fica em src/design/scheme.ts.
try {
  var choice = localStorage.getItem('pairmodoro:theme')
  if (choice === 'light' || choice === 'dark') {
    document.documentElement.dataset.theme = choice
    var bar = choice === 'dark' ? '#1A1210' : '#F4442E'
    document.querySelectorAll('meta[name="theme-color"]').forEach(function (meta) {
      meta.content = bar
    })
  }
} catch {
  // Sem armazenamento: fica o tema do sistema.
}
