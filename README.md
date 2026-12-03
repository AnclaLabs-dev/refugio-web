# Refugio · Frontend

Frontend de **Refugio**, una billetera multimoneda para consultar saldos y cotizaciones, realizar conversiones y seguir objetivos de ahorro.

Proyecto desarrollado por **Ancla Labs**.

> Refugio funciona con fondos ficticios. No opera con dinero real.

## Enlaces

- [Aplicación](https://refugio-web-seven.vercel.app)
- [Repositorio frontend](https://github.com/AnclaLabs-dev/refugio-web)
- [Repositorio backend](https://github.com/AnclaLabs-dev/refugio-api)
- [Documentación de la API](https://refugio-api-production-1c49e3aa.up.railway.app/api-docs)

La aplicación desplegada puede diferir de una rama local o de cambios pendientes de revisión.

## Tecnologías

| Tecnología | Uso |
| --- | --- |
| React 19 | Interfaz y componentes |
| TypeScript 6 | Tipado |
| Vite 8 | Desarrollo y compilación |
| Tailwind CSS 4 | Estilos y diseño responsive |
| React Router 7 | Navegación |
| Firebase Authentication | Autenticación |
| Recharts | Gráficos de cotizaciones |
| Vitest | Ejecución de tests |
| React Testing Library | Pruebas de componentes |
| user-event | Interacciones del usuario en tests |
| jest-dom | Aserciones sobre el DOM |
| jsdom | Entorno de navegador para tests |
| ESLint | Análisis estático |
| Vercel | Despliegue |

Las versiones declaradas están en `package.json`. Las versiones resueltas se registran en `package-lock.json`.

## Funcionalidades

### Autenticación y cuenta

- Registro con nombre, correo y contraseña.
- Inicio y cierre de sesión con Firebase Authentication.
- Persistencia de sesión y rutas protegidas.
- Sincronización de la cuenta con el backend.
- Acceso al perfil del usuario.
- Validaciones y mensajes de error en español.

### Inicio y billetera

- Consulta de saldos en ARS, USD, USDT y BTC.
- Estados de carga, error y ausencia de balances.
- Reintento de consultas.
- Recuperación de la billetera mediante sincronización ante un usuario no sincronizado.
- Actualización de saldos después de las conversiones.

Los saldos se administran en el backend y representan fondos ficticios.

### Cotizaciones y comparador histórico

- Cotizaciones de referencia obtenidas desde el backend.
- Información de compra, venta, fuente y antigüedad.
- Consulta de historial para USD/ARS, BTC/USD y USDT/USD.
- Selección de períodos de 30, 90 y 180 días.
- Gráfico y resumen del período.

El comparador contiene un mecanismo de respaldo con datos sintéticos cuando no obtiene historial suficiente. Antes de utilizar el gráfico como evidencia de cotizaciones históricas reales, debe verificarse la respuesta de la API y la identificación de esos datos de respaldo.

### Comprar y vender

- Compra y venta entre monedas fiat y criptomonedas.
- Selección ordenada como “Entregás” y “Recibís”.
- Validación del monto en tiempo real y al enviar el formulario.
- Comprobación de formato, monto positivo, decimales y saldo disponible.
- Botón de vista previa deshabilitado mientras el importe sea inválido o no se haya consultado el saldo.
- Campo vacío sin mensajes de error al entrar.
- Aceptación de coma o punto decimal, sin separadores de miles.
- Tratamiento de un separador decimal incompleto: permite continuar escribiendo y muestra el error al salir del campo si no se completa.
- Eliminación del error al corregir el importe.
- Vista previa con importe estimado, tasa, spread, fuente y fecha.
- Formulario que se contrae al obtener una cotización.
- Vista previa ampliada para revisar y confirmar.
- Edición de la operación y actualización de la cotización.
- Bloqueo de confirmación ante una referencia desactualizada.
- Resultado con importes, saldos posteriores, fecha e identificador.
- Recuperación de solicitudes pendientes mediante idempotencia.

### Intercambiar

Pares disponibles:

- ARS → USD.
- USD → ARS.
- USDT → BTC.
- BTC → USDT.

Incluye inversión del par, validación del importe en tiempo real, vista previa, confirmación y actualización de saldos.

Al cambiar o invertir las monedas, se limpian el monto, sus errores y la vista previa.

Utiliza la misma función de validación que Comprar/Vender, con comprobaciones de formato, monto positivo, decimales y saldo disponible. La validación también se ejecuta al enviar el formulario.

Comparte con Comprar/Vender el mecanismo de recuperación de solicitudes pendientes en la misma pestaña y cuenta.

### Movimientos

- Consulta del historial de transacciones.
- Filtros por tipo de movimiento y moneda.
- Detalle de la operación y copia de su identificador.
- Información de importes, tasa, fuente y saldos posteriores.
- Estado del correo de comprobante cuando está disponible.
- Actualización y carga de más movimientos.

La implementación incluye registros de ejemplo como respaldo cuando no obtiene movimientos. Deben distinguirse de las transacciones de la cuenta. Los valores de respaldo de auditoría tampoco deben interpretarse como confirmaciones del servidor.

### Metas de ahorro

- Consulta de la meta activa.
- Creación y edición mediante el backend.
- Persistencia del nombre y del objetivo después de recargar.
- Objetivo expresado en USD.
- Inclusión de ARS, USD, USDT y BTC en la valuación del ahorro.
- Tarjeta por moneda con el saldo original y su equivalente en USD.
- Pesos convertidos a USD según las cotizaciones utilizadas por el backend.
- Valuación de las criptomonedas a precio de mercado, sin asumir paridad fija de USDT.
- Progreso obtenido directamente de `/goals`.
- Importe acumulado, porcentaje alcanzado e importe restante informados por el servidor.
- Barra limitada visualmente al 100 %, conservando el porcentaje real cuando supera el objetivo.
- Tratamiento del progreso no disponible sin eliminar la meta.
- Avisos de cotizaciones desactualizadas.
- Actualización al abrir la pantalla, volver a la pestaña y periódicamente mientras permanece visible.
- Validaciones y manejo de conflictos.
- Consulta al servidor después de un resultado de guardado incierto.

Crear una meta no reserva ni mueve fondos.

**Composición y progreso:** `/wallet/summary` proporciona la composición y el total de los saldos valuados en USD. `/goals` proporciona el progreso de la meta sobre el patrimonio total, incluido ARS. El frontend utiliza ese progreso sin recalcularlo.

Las consultas se realizan por separado y pueden tener distintos horarios de valuación. La pantalla muestra esas fechas; pueden existir diferencias entre el total del resumen y el importe considerado para el progreso.

Un error al consultar la composición de saldos no elimina la meta ni impide mostrar un progreso válido recibido desde `/goals`.

### Asistente Refugio

- Integración con `POST /chat`.
- Consultas sobre Refugio y temas financieros.
- Historial en `sessionStorage`.
- Indicador de escritura.
- Sugerencias contextuales.
- Contador de caracteres.
- Manejo de HTTP 429 y tiempo de espera.
- Reinicio de la conversación.

### Interfaz

- Navegación lateral en escritorio e inferior en móvil.
- Aviso general “Simulación · Sin dinero real”.
- Títulos con una jerarquía común.
- Iconos diferentes para Comprar/Vender e Intercambiar.
- Componentes reutilizables.
- Formularios con etiquetas y mensajes de validación.
- Distribución adaptable de formulario y vista previa.

## Requisitos

- Node.js compatible con las versiones instaladas de Vite y Vitest. Se recomienda una versión LTS actual, como Node.js 24.
- npm.
- Git.
- Configuración web de Firebase para ejecutar la aplicación.
- Acceso al backend para probar la integración real.

Los tests descritos abajo utilizan servicios simulados y no necesitan iniciar sesión ni conectarse a la API.

## Instalación

### 1. Clonar y seleccionar la rama

```bash
git clone https://github.com/AnclaLabs-dev/refugio-web.git
cd refugio-web
git switch dev
git pull --ff-only origin dev
```

### 2. Instalar dependencias

```bash
npm ci
```

`npm ci` instala las versiones del lockfile. Si se agregan dependencias, deben versionarse tanto `package.json` como `package-lock.json`.

### 3. Configurar el entorno

Crear `.env.local` a partir de `.env.example`.

PowerShell:

```powershell
Copy-Item .env.example .env.local
```

macOS o Linux:

```bash
cp .env.example .env.local
```

Completar la configuración pública de Firebase con los nombres utilizados en `src/services/firebase.ts`.

Configurar el backend:

```env
VITE_API_URL=https://refugio-api-production-1c49e3aa.up.railway.app
```

También se admite `VITE_API_BASE_URL`. Si ambas están definidas, `VITE_API_URL` tiene prioridad.

Las variables `VITE_` se incorporan al código del navegador. No deben contener claves privadas ni credenciales de servicio.

No subir `.env.local` al repositorio.

### 4. Iniciar el servidor

```bash
npm run dev
```

Abrir la dirección `Local` indicada en la terminal. Habitualmente es:

```text
http://localhost:5173
```

Después de modificar variables de entorno, reiniciar Vite.

## Comandos

| Comando | Descripción |
| --- | --- |
| `npm run dev` | Inicia el servidor de desarrollo |
| `npm run build` | Comprueba TypeScript y genera `dist/` |
| `npm run preview` | Sirve el build para revisión local |
| `npm run lint` | Ejecuta ESLint |
| `npm test` | Ejecuta todos los tests una vez |
| `npm run test:watch` | Ejecuta Vitest en modo interactivo |
| `npm run test:coverage` | Ejecuta toda la suite y genera reporte de cobertura (`v8`) |
| `npm run test:email` | Ejecuta el script local de correo, independiente de Vitest |

El script de correo requiere su propia configuración. No forma parte de las pruebas de componentes ni de la comprobación habitual del frontend.

## Tests automatizados

Configuración en `vite.config.ts`:

- Vitest.
- Entorno `jsdom`.
- React Testing Library.
- Interacciones con `user-event`.
- Aserciones de `jest-dom`.

Los archivos están agrupados en:

```text
src/test/
├── setup.tsx
├── fixtures.ts
├── utils.test.ts
├── services.api.test.ts
├── services.domain.test.ts
├── AuthContext.test.tsx
├── AuthFlows.test.tsx
├── DashboardPage.test.tsx
├── TradePage.test.tsx
├── SwapPage.test.tsx
├── TransferPage.test.tsx
├── MovementsPage.test.tsx
├── GoalsPage.test.tsx
├── ProfilePage.test.tsx
├── AssistantPage.test.tsx
├── FormattedMessage.test.tsx
├── QuotesAndComparator.test.tsx
├── UiAndNavigation.test.tsx
└── SeoAndLoaders.test.tsx
```

### Ejecución

Todos los tests:

```bash
npm test
```

Con reporte de cobertura (`text`, `html` en `coverage/` y `lcov`):

```bash
npm run test:coverage
```

Un archivo:

```bash
npm test -- src/test/TradePage.test.tsx
```

Modo interactivo:

```bash
npm run test:watch
```

### Casos verificados

La suite actual cuenta con **157 tests en 17 archivos**, cubriendo las 11 pantallas, los servicios HTTP/dominio, las utilidades financieras (`BigInt` e idempotencia), la autenticación y los componentes críticos de UI:

| Módulo / Pantalla | Tests | Casos principales |
| --- | ---: | --- |
| Utilidades (`amounts`, `pendingOperations`, `validateOperationAmount`) | 10 | Aritmética `BigInt`, formateo `es-AR`, spreads, validación de depósitos, persistencia en `sessionStorage` y payloads corruptos |
| Cliente HTTP (`services/api.ts`) | 9 | Inyección de token Bearer, protección anti-`//`, `401` sin sesión, `requiresAuth: false`, `FormData`, `204`, JSON inválido, prioridad de errores y `Retry-After` en `429` |
| Servicios de dominio y errores de auth | 12 | Auto-sync `404` en `/wallet` y `/me`, límites de historial/mensaje en chat, querystrings de historial y cotizaciones, alias y códigos Firebase |
| `AuthContext`, `ProtectedRoute`, `LoginPage` y `RegisterPage` | 14 | Sincronización `/auth/sync`, `register` sin race condition, Account Linking con Google, reset de contraseña, redirección con `state.from` y validaciones de formularios |
| Comprar/Vender (`TradePage`) | 27 | Validación en tiempo real, decimales BTC, saldo exacto/exceso, preview, `stale`, confirmación, `409`, `503`, `replayed: true`, `sessionStorage` bloqueado/corrupto y recuperación idempotente |
| Intercambiar (`SwapPage`) | 27 | Cuatro pares, inversión, límites de saldo, coma decimal, vista previa, `stale`, confirmación, `409`, `replayed: true`, fallo de almacenamiento y recuperación idempotente |
| Transferencias (`TransferPage`) | 7 | Validación/normalización de alias, anti-autotransferencia, `404`, porcentajes `BigInt`, tope diario, comprobante, idempotencia persistente en `sessionStorage` y recuperación tras recarga |
| Billetera y Recargas (`DashboardPage`) | 5 | Balances formateados, error/reintento, recargas con coma decimal y límites exactos, idempotencia persistente, banner de recuperación y rechazo `422` |
| Historial (`MovementsPage`) | 5 | Estado vacío real sin datos demo, error real con reintento, filtros combinados, paginación por cursor y modal de detalle por teclado/clic |
| Metas de ahorro (`GoalsPage`) | 16 | Estado vacío, crear/editar/cancelar, topes y validaciones, composición USD, progreso del servidor, `stale` en progreso y resumen, `409` y resiliencia a formato inválido |
| Perfil (`ProfilePage`) | 5 | Carga y limpieza de `localStorage` legacy, edición de nombre y alias, modal de confirmación, cooldown de 24h, resincronización ante `422` y logout |
| Asistente y `FormattedMessage` | 9 | Modal de reinicio, envío `Enter`/`Shift+Enter`, sugerencias, rate limit `429` con countdown, filtrado de errores del historial, `sessionStorage` corrupto y escape anti-XSS |
| Cotizaciones y Comparador (`QuotesPanel`, `RateHistoryComparator`) | 5 | Cotizaciones `stale`, refresco manual y polling de 5 min, cálculo de rendimientos alcista/bajista, cambio de par/período y fallback histórico |
| UI, Navegación, Landing y SEO | 6 | Focus trap y bloqueo durante `loading` en `ConfirmModal`, navegación y logout en `AppLayout`, CTAs/error/menú móvil en `LandingPage` y `useDocumentTitle` |

Las pruebas de operaciones comprueban que los importes inválidos no generen consultas de cotización ni confirmaciones.

Los tests de Metas también comprueban que un error en `/wallet/summary` no oculte un progreso válido de `/goals`, y que un conflicto 409 no se anuncie como una creación exitosa.

### Aislamiento y alcance

- La autenticación está simulada.
- Los servicios de operaciones, billetera, metas y resumen están simulados.
- Las solicitudes inesperadas se rechazan.
- Los tests no modifican saldos ni metas del servidor.
- El almacenamiento del navegador se limpia entre pruebas.
- Las páginas y sus componentes de formulario se ejercitan mediante interacciones del usuario.

Estas pruebas no verifican Firebase, PostgreSQL, el envío real de correos ni el despliegue de la API.

La prueba de recuperación de una meta comprueba que la pantalla vuelve a consultar el servicio. La persistencia real debe comprobarse también contra el backend.

jsdom no verifica la distribución visual: el responsive necesita revisión en navegador.

El reporte de cobertura (`npm run test:coverage`) mide líneas, sentencias, ramas y funciones sobre `src/` usando `@vitest/coverage-v8`. Los endpoints serverless de `api/` quedan excluidos temporalmente hasta definir su migración con el backend.

## Conexión con el backend

API:

```text
https://refugio-api-production-1c49e3aa.up.railway.app
```

### Autenticación

Los endpoints protegidos reciben un ID token de Firebase:

```http
Authorization: Bearer <firebaseIdToken>
```

`apiFetch` obtiene el token de la sesión y lo incorpora a las solicitudes protegidas.

### Endpoints principales

| Método | Ruta | Uso |
| --- | --- | --- |
| POST | `/auth/sync` | Sincronizar la cuenta |
| GET | `/wallet` | Consultar saldos |
| POST | `/wallet/deposit` | Recargar saldo de simulación |
| GET | `/rates` | Consultar cotizaciones |
| GET | `/rates/history` | Consultar historial de cotizaciones |
| POST | `/exchange/quote` | Consultar una conversión estimada |
| POST | `/exchange` | Confirmar una conversión |
| GET | `/wallet/transactions` | Consultar movimientos |
| GET | `/wallet/summary` | Consultar la composición y la valuación total de los saldos |
| GET | `/goals` | Consultar meta activa, progreso e historial |
| POST | `/goals` | Crear una meta |
| PATCH | `/goals/:id` | Editar una meta |
| POST | `/chat` | Consultar al asistente |

La disponibilidad de una ruta en el repositorio no garantiza que esté desplegada en todos los entornos. El contrato completo se consulta en Swagger.

### CORS y proxy local

El cliente puede realizar solicitudes directas al backend. En ese caso, el origen del navegador debe estar permitido por CORS.

Orígenes utilizados por el equipo:

```text
http://localhost:5173
https://refugio-web-seven.vercel.app
```

Si cambia el puerto o se utiliza una URL de preview, debe verificarse su autorización.

Vite también configura un proxy local para `/api-proxy`, que elimina ese prefijo y reenvía la solicitud al backend. Solo interviene cuando el cliente utiliza esa ruta; no afecta las solicitudes directas a la URL de Railway.

### Validación de importes

Comprar/Vender e Intercambiar utilizan la función compartida:

```text
src/utils/validateOperationAmount.ts
```

Comprueba:

- Campo no vacío para habilitar la consulta.
- Formato decimal válido.
- Monto mayor que cero.
- Cantidad de decimales admitida por la moneda.
- Disponibilidad del saldo para validar.
- Importe que no supere el saldo de origen.

La comparación de importes se realiza sobre cadenas decimales, sin convertir los montos a `Number`.

Los decimales se toman del saldo informado por el backend. Mientras ese saldo no está disponible, se utilizan las referencias de formato ARS y USD con 2 decimales, USDT con 6 y BTC con 8. La vista previa permanece deshabilitada hasta disponer del saldo.

La coma decimal se normaliza a punto antes de enviar la solicitud.

El punto y la coma se interpretan como separadores decimales, no como separadores de miles.

Las comprobaciones del frontend no reemplazan las validaciones del backend, que determina si la operación puede ejecutarse con los saldos y cotizaciones vigentes.

### Importes e idempotencia

Los servicios reciben importes monetarios como texto. Las pantallas de operaciones conservan ese formato para validar y enviar cantidades.

En Metas, el frontend muestra los importes y el porcentaje devueltos por el servidor. Utiliza `bigint` para validar el objetivo, representar importes en centavos y limitar la barra de progreso sin recalcular el porcentaje.

La presentación de importes en otras secciones puede utilizar formateadores numéricos; debe evitarse asumir precisión monetaria uniforme en toda la aplicación.

Comprar/Vender e Intercambiar conservan una solicitud pendiente por cuenta en `sessionStorage`, dentro de la misma pestaña. Un reintento utiliza el mismo importe, monedas y clave de idempotencia.

No se debe generar otra operación hasta resolver la solicitud pendiente.

## Organización

```text
src/
├── assets/          Recursos visuales
├── components/
│   ├── chat/        Componentes del asistente
│   ├── dashboard/   Saldos, cotizaciones y gráficos
│   ├── layout/      Navegación y layout
│   └── ui/          Componentes reutilizables
├── context/         Autenticación
├── hooks/           Hooks compartidos
├── pages/           Pantallas
├── services/        Cliente HTTP y servicios
├── test/            Configuración, fixtures y tests
├── types/           Tipos compartidos
├── utils/           Validaciones y funciones compartidas
├── App.tsx          Aplicación y rutas
├── index.css        Estilos generales
└── main.tsx         Punto de entrada
```

## Verificación antes de un PR

```bash
npm test
npm run lint
npm run build
```

Completar también las pruebas manuales correspondientes al cambio.

### Operaciones

- Abrir cada pantalla y comprobar que el campo vacío no muestre errores.
- Ingresar cero, un importe negativo y caracteres no numéricos.
- Ingresar más decimales que los permitidos por la moneda.
- Comprobar que los errores aparezcan mientras se escribe.
- Verificar que la vista previa permanezca deshabilitada con un importe inválido.
- Completar un importe con coma o punto decimal.
- Verificar el comportamiento de un separador decimal incompleto.
- Corregir el importe y comprobar que desaparezca el error.
- Ingresar el saldo exacto y un importe mínimo superior.
- Cambiar o invertir las monedas y comprobar que se limpien el monto y sus errores.
- Consultar una vista previa con saldo disponible.
- Verificar que confirmar requiera aceptación.
- Editar y volver a consultar.
- Confirmar y comprobar la actualización de saldos.
- Revisar la recuperación de solicitudes pendientes sin duplicar operaciones.

### Metas

- Crear una meta y recargar.
- Editarla y volver a recargar.
- Verificar nombre y objetivo.
- Comprobar que aparezcan ARS, USD, USDT y BTC.
- Revisar el saldo original en ARS y su equivalente en USD.
- Comprobar el progreso informado por `/goals`.
- Verificar las fechas de valuación del resumen y del progreso.
- Comprobar que un error en la composición de saldos no elimine la meta ni oculte un progreso válido del servidor.
- Verificar el mensaje de progreso no disponible cuando `/goals` devuelve `progress: null`.

### Estados vacíos y errores

- Cuenta con saldos en cero.
- Cuenta sin meta activa.
- Error al consultar la billetera.
- Error al consultar metas.
- Falta de cotizaciones.
- Historial vacío o sin coincidencias.
- Identificación de cualquier dato de ejemplo o respaldo.

### Responsive y accesibilidad

Revisar al menos en anchos de 320, 375, 768 y 1280 píxeles:

- Ausencia de desplazamiento horizontal.
- Títulos y textos legibles.
- Importes largos dentro de sus tarjetas.
- Tarjetas de las cuatro monedas de Metas sin desbordamientos.
- Formulario y vista previa apilados en móvil.
- Vista previa ampliada en escritorio después de cotizar.
- Botones accesibles y sin superposiciones.
- Navegación inferior sin tapar contenido.
- Formularios utilizables con teclado.
- Foco visible y mensajes de error comprensibles.
- Mensajes de validación visibles sin tapar controles.

Las pruebas automatizadas no sustituyen estas comprobaciones visuales.

## Despliegue

El frontend se despliega en Vercel.

```text
Comando de build: npm run build
Directorio de salida: dist
```

Configurar las variables públicas de Firebase y la URL del backend en el entorno correspondiente.

Las variables de Vite se incorporan durante el build. Si cambian, debe generarse un nuevo despliegue.

Comprobar también CORS y los dominios autorizados en Firebase.

Para revisar un build local:

```bash
npm run build
npm run preview
```

## Flujo de trabajo

- `main`: versión estable.
- `dev`: integración.
- `feat/...`: funcionalidades.
- `fix/...`: correcciones.
- `test/...`: pruebas y su configuración.
- `docs/...`: documentación.

Crear ramas desde un `dev` actualizado y abrir los PR hacia `dev`.

Ejemplo de commit:

```bash
git commit -m "feat: validar montos en tiempo real en compra venta e intercambios"
```

Antes del merge:

1. Ejecutar tests, lint y build.
2. Probar manualmente el flujo afectado.
3. Revisar los archivos incluidos.
4. Solicitar revisión a otro integrante.
5. Resolver comentarios y conflictos.
6. Eliminar la rama cuando ya no esté en uso.

## Limitaciones y próximos pasos

- El importe de la vista previa es estimado y puede variar al confirmar.
- No se ha verificado un control automático que bloquee la operación por una variación de cotización superior al 1 %.
- La recuperación de solicitudes pendientes depende del almacenamiento de la pestaña; no es una cola persistente entre dispositivos.
- La composición de saldos y el progreso de Metas se consultan por separado y pueden mostrar distintos momentos de valuación.
- Debe revisarse la presentación de datos sintéticos o de ejemplo en comparador e historial.
- La suite actual cubre componentes de operaciones y metas; no es una prueba integral de toda la aplicación.
- La revisión visual responsive, de accesibilidad y de estados vacíos debe completarse sobre la versión a entregar.

El estado del README debe mantenerse alineado con los PR integrados y el tablero del equipo.