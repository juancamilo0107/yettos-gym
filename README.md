# Yettos Gym · Salud y Vida

Sistema de gestión del gimnasio Yettos Gym (Tauramena, Casanare).

## Tecnología

- Frontend: Vite + React + TypeScript + Tailwind, publicado en GitHub Pages.
- Backend: Supabase (PostgreSQL, Auth, RLS, funciones SQL y Edge Functions).

## Desarrollo local

1. Instala Node LTS y Git.
2. Copia `.env.example` a `.env.local` y pon la URL del proyecto y la llave **pública** de Supabase.
3. `npm install`
4. `npm run dev`

La llave secreta de Supabase nunca va en este repositorio ni en el navegador.

## Base de datos

Los cambios de esquema están en `supabase/migrations/` y se aplican con la CLI:

```bash
npx supabase login
npx supabase link --project-ref <ref-del-proyecto>
npx supabase db push
```

Edge Functions:

```bash
npx supabase functions deploy admin-users
```

## Publicación

Cada push a `main` publica el sitio con GitHub Actions. El build necesita los secretos
`VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY` en el repositorio.

## Respaldos

Los respaldos de la base de datos están en un repositorio privado aparte. Nunca se suben a este repositorio.
