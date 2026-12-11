# Calendario familiar

Aplicación web estática e independiente en español. Al desplegar este repositorio, la app se sirve en la ruta raíz del dominio. La interfaz sigue el calendario semanal del diseño de referencia: navegación temporal, vistas Año/Mes/Semana, leyenda por categorías, paneles de eventos y edición del día.

No requiere compilación. Para desarrollar localmente, sirve el repositorio con `vercel dev` después de configurar las variables descritas en [`sql/calendar-app/DEPLOYMENT.md`](sql/calendar-app/DEPLOYMENT.md). Ejecuta las pruebas con `npm test`.

El calendario usa tablas independientes (`fw_calendar_*`). Las categorías/colores, eventos, estados hechos y notas diarias se guardan en Supabase.
