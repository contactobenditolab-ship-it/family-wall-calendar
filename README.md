# Calendario familiar

Aplicación web estática e independiente en español. Al desplegar este repositorio, la app se sirve en la ruta raíz del dominio. Incluye vistas Año/Mes/Semana y una agenda diaria principal con escala completa de 24 horas, eventos sin hora, notas y edición desde la agenda. El calendario comienza en 2027 y permite navegar a otros años.

El botón **Imprimir** permite imprimir la vista seleccionada con estilos preparados para papel.

No requiere compilación. Para desarrollar localmente, sirve el repositorio con `vercel dev` después de configurar las variables descritas en [`sql/calendar-app/DEPLOYMENT.md`](sql/calendar-app/DEPLOYMENT.md). Ejecuta las pruebas con `npm test`.

El calendario usa tablas independientes (`fw_calendar_*`). Las categorías/colores, eventos, estados hechos y notas diarias se guardan en Supabase.
