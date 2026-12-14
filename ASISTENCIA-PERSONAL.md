# Aviso de salida, PIN y correcciones de asistencia
El aviso de salida se publica desde main por separado. No bloquea el cierre de caja cuando deja continuar con confirmación. Los otros cambios usan las marcaciones y el dispositivo compartido ya existentes. No se cambian gastos, pagos ni adelantos.

## Activación del panel privado
1. En el proyecto existente de Supabase de Cuentas Claras, verifica esquema y funciones instaladas. Antes de modificar producción, exporta las definiciones de las funciones y sus permisos y valida en una copia aislada. No uses el proyecto de Grafiplot Admin.
2. Aplica primero `supabase/owner-clock-hours.sql` si no está instalado. Aplica después `supabase/attendance-controls.sql`, una sola vez. Luego publica esta rama. La migración conserva las funciones previas bajo nombres privados de acceso, revoca el acceso de clientes a las versiones originales y no sobrescribe marcaciones reales. El resultado de la corrección se aplica a las vistas; el historial conserva los motivos y la hora previa.
3. En el resumen de Cuentas Claras, asigna un PIN por trabajador para activarlo. Los trabajadores sin PIN configurado siguen marcando como antes. No autorices otro celular únicamente para probar: se sustituye el anterior.
4. En el mismo navegador autorizado, verifica entrada/salida y cierre con un turno de prueba en un entorno aislado. Comprueba que anónimos y dispositivos de administrador no autorizados no puedan obtener ni corregir marcaciones. En producción verifica el acceso de solo lectura antes de cargar marcaciones reales.

## Verificación local
`node --test tests/clock-hours.test.mjs` y `pnpm exec vite build --config vite.pages.config.ts`. El fixture SQL usa `@electric-sql/pglite@0.3.14` en una base desechable; instala esa dependencia en un directorio aparte, junto con una copia de `tests/` y `supabase/`, y ejecuta `node tests/attendance-sql.fixture.mjs`. No prueba la configuración de producción sin acceso al proyecto.
