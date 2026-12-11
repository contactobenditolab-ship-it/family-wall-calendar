# Calendario familiar

Aplicación web estática e independiente en español. Al desplegar este repositorio, la app se sirve en la ruta raíz del dominio. Incluye vistas Año/Mes/Semana y una agenda diaria principal con escala completa de 24 horas, eventos sin hora, notas y edición desde la agenda. El calendario comienza en 2027 y permite navegar a otros años.

El botón **Imprimir** permite imprimir la vista seleccionada con estilos preparados para papel.

Al crear un evento, se puede repetir a diario, semanalmente en días seleccionados o mensualmente hasta una fecha final; también se pueden especificar fechas concretas, por ejemplo para actividades extraescolares. Cada ocurrencia se guarda como evento independiente para poder editarla desde su día.

No requiere compilación. Para desarrollar localmente, sirve el repositorio con `vercel dev` después de configurar las variables descritas en [`sql/calendar-app/DEPLOYMENT.md`](sql/calendar-app/DEPLOYMENT.md). Ejecuta las pruebas con `npm test`.

El calendario usa tablas independientes (`fw_calendar_*`). Las categorías/colores, eventos, estados hechos y notas diarias se guardan en Supabase.

Opcionalmente muestra, en solo lectura, los eventos de la app Family Wall (`FAMILYWALL_SUPABASE_URL` y `FAMILYWALL_SUPABASE_ANON_KEY`, ver el despliegue).

## Bendito Lab (solo lectura)

Opcionalmente muestra Producción (inicio y entrega de órdenes de bendito-os, como punto) y Citas (calendario de Google "Citas · Bendito Lab"). Variables de entorno en Vercel, todas opcionales:

- `BENDITO_SUPABASE_URL`, `BENDITO_SUPABASE_ANON_KEY` y `BENDITO_PRODUCCION_TOKEN`: Producción, vía la función `calendario_produccion` del Supabase de bendito-os.
- `BENDITO_CITAS_ICAL_URL`: dirección secreta en formato iCal del calendario Citas (Google Calendar → Configuración del calendario → Integrar el calendario). Las citas con repetición no se muestran.
