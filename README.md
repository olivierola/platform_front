# platform_front

Front allégé de la plateforme : seulement la connexion et le tableau de service Cyberpo (création et pilotage des agents).

## Ce qu'il contient

- Connexion : `/login`, `/signup`, `/onboarding`, `/welcome`, `/accept-invite`
- Choix de l'organisation et du projet : `/orgs`, `/orgs/:org/projects`, `/orgs/:org/new`
- Retours OAuth des outils connectés : `/mcp/callback`, `/connectors/callback`
- Tableau de service : `/app/:org/:projet/service/:id/...`

Toute autre adresse d'un projet (`/app/:org/:projet/...`) ouvre son tableau de service. Si le projet n'en a pas encore, un tableau « Cyberpo » est créé.

Absents : le site public, l'administration, Cyberlogie, Cyberbuild.

## Lancer

```bash
cp .env.example .env   # VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY, VITE_API_URL
npm install
npm run dev            # http://localhost:5174
```

Le backend reste celui du dépôt principal (`backend/`).

## Code partagé avec le backend

`src/shared/` est une copie de quelques fichiers de `backend/src/edge/_shared/` (types et règles communes). À recopier si le backend les change.
