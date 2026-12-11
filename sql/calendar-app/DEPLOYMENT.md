# Despliegue del calendario

Este repositorio es independiente: Vercel sirve la aplicación estática desde la raíz y su conexión se configura con la función `/api/calendar-config`.

1. En Supabase, abre **SQL Editor**, revisa y ejecuta [`migration.sql`](./migration.sql).
2. En la configuración del proyecto de Vercel, añade:
   - `CALENDARIO_SUPABASE_URL`: URL del proyecto Supabase, por ejemplo `https://<project-ref>.supabase.co`.
   - `CALENDARIO_SUPABASE_ANON_KEY`: clave publicable/anon del proyecto (nunca una `service_role`).
   Aplica las variables a los entornos que uses y vuelve a desplegar.
3. Abre el dominio raíz del despliegue. Si la configuración o la base de datos no están disponibles, la app muestra un error visible y permite reintentar.

Para desarrollo local con `vercel dev`, configura esas mismas variables en el entorno local de Vercel. No guardes valores reales en el repositorio ni los incluyas en archivos `.env` compartidos.

La migración habilita RLS y aplica políticas de acceso compartido de lectura/escritura, igual que el modelo familiar actual del repositorio. La clave anon es pública; RLS no autentica a personas concretas. Si el calendario necesita privacidad por usuario, habrá que incorporar Supabase Auth y restringir las políticas antes de usarlo con datos privados.

La migración es repetible: crea tablas/índice si faltan, reemplaza sus políticas y añade categorías de ejemplo solo cuando su nombre aún no existe. No elimina eventos ni notas existentes.

## Conexión con FamilyWall (opcional, solo lectura)

La app puede mostrar los eventos de FamilyWall junto a los propios, con la categoría «FamilyWall».

1. En la app de FamilyWall: **Calendar → ajustes del calendario → calendario de tu Circle → Generate iCal**, y copia el enlace.
2. En Vercel añade la variable `FAMILYWALL_ICS_URL` con ese enlace (acepta `https://` o `webcal://`) y vuelve a desplegar. No lo guardes en el repositorio: quien tenga el enlace puede ver tu calendario de FamilyWall.
3. Si la variable no existe, la app funciona igual y no muestra nada de FamilyWall.

Los eventos de FamilyWall no se pueden editar desde aquí ni se guardan en Supabase: se leen del enlace iCal al abrir la página. Importante: `/api/familywall-ics` es público igual que `/api/calendar-config`, así que cualquiera con la URL de la app puede leer esos eventos.
