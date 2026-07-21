# AgendaZap — setup e deploy no Firebase

## 1. Criar o projeto Firebase
1. https://console.firebase.google.com → Criar projeto.
2. Ative **Authentication** → método "E-mail/senha".
3. Ative **Firestore Database** (modo produção, região `southamerica-east1` pra menor latência no Brasil).

## 2. Credenciais
- **Client (público):** Configurações do projeto → Seus apps → Web app → copiar `apiKey`, `authDomain`, `projectId` para `NEXT_PUBLIC_FIREBASE_*` no `.env.local`.
- **Admin (privado):** Configurações do projeto → Contas de serviço → Gerar nova chave privada → baixa um JSON. Copie `project_id`, `client_email` e `private_key` (mantendo os `\n` literais) para `FIREBASE_*` no `.env.local`. **Nunca** commitar esse arquivo.

## 3. Instalar dependências e rodar localmente
```bash
cd apps/web
cp .env.example .env.local   # preencher com os valores acima
npm install
npm run dev
```

## 4. Deploy
```bash
npm install -g firebase-tools
firebase login
firebase experiments:enable webframeworks   # necessário pro Hosting servir o Next.js (SSR + Server Actions)
```
Edite `.firebaserc` na raiz do projeto trocando `SEU_PROJECT_ID_AQUI` pelo Project ID real.

Configure as variáveis de ambiente de servidor no Hosting (Server Actions rodam em Cloud Functions por trás dos panos):
```bash
firebase apphosting:secrets:set FIREBASE_PRIVATE_KEY
# ou, se estiver usando Cloud Functions clássico via firebase.json hosting,
# configure as env vars pelo Console do Firebase Hosting > Backend > Variáveis de ambiente
```

Depois, a partir da raiz do repo:
```bash
firebase deploy --only hosting,firestore:rules,firestore:indexes
```

## 5. Motor de IA (Cloud Functions)
```bash
cd functions
cp .env.example .env       # preencher ANTHROPIC_API_KEY, TWILIO_*
npm install
npm run build
```
No console do Twilio, configure o webhook do WhatsApp Sandbox (ou número
dedicado, em produção) para apontar pra:
`https://SEU_DOMINIO_HOSTING/api/whatsapp/webhook`

Deploy de tudo junto, a partir da raiz:
```bash
firebase deploy --only hosting,firestore:rules,firestore:indexes,functions
```

## 6. Cobrança (Asaas)
1. Crie uma conta em https://sandbox.asaas.com (testes) — copie a API Key em Configurações > Integrações.
2. Configure um webhook em Configurações > Integrações > Webhooks apontando para
   `https://SEU_DOMINIO_HOSTING/api/asaas/webhook`, evento "Pagamentos", e defina um
   **Token de autenticação** — use esse mesmo valor em `ASAAS_WEBHOOK_TOKEN`.
3. Preencha `ASAAS_API_KEY`, `ASAAS_WEBHOOK_TOKEN` e `PLANO_VALOR_REAIS` no `.env.local` (web) e no `.env` (functions).
4. Ao trocar de sandbox pra produção, troque `ASAAS_API_URL` para `https://api.asaas.com/v3` nos dois lugares.

## Observações importantes
- **`firestore.rules` nega tudo do client SDK de propósito.** Todo acesso ao Firestore passa pelo Admin SDK (`lib/firebase/admin.ts`), chamado só de Server Actions e API routes. Se algum dia você adicionar leitura direta do Firestore no browser, vai precisar reescrever essas regras com validação de tenant — hoje elas dependem 100% do servidor ser a única porta de entrada.
- **O suporte do Firebase Hosting a Next.js (App Router, Server Actions) ainda é rotulado "web frameworks" e pode exigir ajustes** dependendo da versão do `firebase-tools` no momento do deploy — se o deploy falhar, o fallback mais estável é publicar em Cloud Run diretamente (`gcloud run deploy` com um `Dockerfile` do Next.js) e apontar o domínio do Firebase Hosting como proxy, mas isso é um passo a mais que não cobri aqui.
