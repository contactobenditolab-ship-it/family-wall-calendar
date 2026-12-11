# Esquema de datos del calendario

La migración crea:

- `fw_calendar_categories`: nombre, color y orden de la leyenda.
- `fw_calendar_events`: título, fecha, categoría, hora de inicio/fin, descripción y estado hecho.
- `fw_calendar_day_notes`: notas independientes por fecha.

Las notas diarias se guardan por separado de los eventos. Al eliminar una categoría, los eventos asociados permanecen y pasan a estar sin categoría.
