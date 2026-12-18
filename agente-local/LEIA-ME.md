# Agente local do WhatsApp

Roda no computador onde o WhatsApp Web será conectado. Passo a passo completo em
[../docs/INSTALACAO.md](../docs/INSTALACAO.md#4-agente-local-do-whatsapp-computador-onde-o-whatsapp-web-fica).

| Comando | O que faz |
|---|---|
| `npm run conectar` | conecta o WhatsApp Web (QR Code), uma única vez |
| `npm run diagnostico` | mostra o que o agente lê do grupo, sem gravar |
| `npm run sincronizar` | lê as mensagens novas agora (`-- --simular` para só testar) |
| `npm run verificar` | lê somente se passaram 3 dias (usado pelo agendamento) |
| `npm run importar -- arquivo.zip --obra "NOVA ALVORADA"` | importa conversa exportada |
| `node src/agente.mjs testar imagem.jpg` | mostra o que é extraído de um comprovante |

Arquivos locais que **nunca** vão para o GitHub: `.env` (credenciais),
`perfil-whatsapp/` (sessão do WhatsApp) e `dados/` (registros).
