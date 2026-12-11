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

## Conexión con Family Wall (opcional, solo lectura)

El calendario puede mostrar los eventos de la app Family Wall (tabla `fw_eventos`) junto a los propios, con la categoría «Family Wall», filtrable en la leyenda.

1. En Vercel añade las variables `FAMILYWALL_SUPABASE_URL` y `FAMILYWALL_SUPABASE_ANON_KEY` con la URL y la clave anon (publicable) del proyecto Supabase de Family Wall, y vuelve a desplegar.
2. Si no existen, la app funciona igual y no muestra nada de Family Wall.

Los eventos no se copian: se leen al abrir la página y no se pueden editar desde aquí (hazlo en Family Wall). Como el resto de la app, `/api/familywall-eventos` es público: cualquiera con la URL del calendario puede leer esos eventos.
