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
- Validación de monto positivo, decimales y saldo disponible.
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

Incluye inversión del par, validación del importe, vista previa, confirmación y actualización de saldos.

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
- Progreso calculado con el equivalente en USD de los saldos USD, USDT y BTC.
- Exclusión de ARS del cálculo mostrado en esta pantalla.
- Valuación de USDT según su cotización, sin asumir paridad fija.
- Porcentaje alcanzado e importe restante.
- Actualización al abrir la pantalla, volver a la pestaña y periódicamente mientras permanece visible.
- Validaciones y manejo de conflictos.
- Consulta al servidor después de un resultado de guardado incierto.

Crear una meta no reserva ni mueve fondos.

**Diferencia de cálculo:** `/goals` devuelve un progreso basado en el patrimonio total, incluido ARS. El frontend conserva el criterio de USD + USDT + BTC y utiliza la composición de `/wallet/summary` para calcular su progreso.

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
├── TradePage.test.tsx
├── SwapPage.test.tsx
└── GoalsPage.test.tsx
```

### Ejecución

Todos los tests:

```bash
npm test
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

La ejecución inicial de esta suite completó **25 tests en tres archivos**.

| Pantalla | Tests | Casos principales |
| --- | ---: | --- |
| Comprar/Vender | 8 | Vista previa, sentido de venta, saldo insuficiente, edición, referencia desactualizada, confirmación, HTTP 409 y recuperación con la misma clave |
| Intercambiar | 8 | Cuatro sentidos de conversión, inversión de monedas, saldo insuficiente, confirmación y error de billetera |
| Metas de ahorro | 9 | Estado vacío, validaciones, creación, recuperación al montar nuevamente, edición, cálculo sin ARS, límite visual de la barra y errores |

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

El número de tests aprobados no representa un porcentaje de cobertura de código. No se ha establecido un umbral de cobertura.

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
| GET | `/wallet/summary` | Consultar la valuación de los saldos |
| GET | `/goals` | Consultar meta activa e historial |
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

### Importes e idempotencia

Los servicios reciben importes monetarios como texto. Las pantallas de operaciones conservan ese formato para validar y enviar cantidades.

El progreso de las metas se calcula en centavos con `bigint`.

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

- Consultar una vista previa con saldo disponible.
- Verificar que confirmar requiera aceptación.
- Editar y volver a consultar.
- Confirmar y comprobar la actualización de saldos.
- Comprobar errores de importe y saldo.
- Revisar la recuperación de solicitudes pendientes sin duplicar operaciones.

### Metas

- Crear una meta y recargar.
- Editarla y volver a recargar.
- Verificar nombre, objetivo y progreso.
- Comprobar que un error de valuación no elimine la meta guardada.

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
- Formulario y vista previa apilados en móvil.
- Vista previa ampliada en escritorio después de cotizar.
- Botones accesibles y sin superposiciones.
- Navegación inferior sin tapar contenido.
- Formularios utilizables con teclado.
- Foco visible y mensajes de error comprensibles.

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
git commit -m "test: agregar pruebas de operaciones y metas de ahorro"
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
- El progreso mostrado en Metas utiliza un criterio distinto del progreso total devuelto por `/goals`.
- Debe revisarse la presentación de datos sintéticos o de ejemplo en comparador e historial.
- La suite actual cubre componentes de operaciones y metas; no es una prueba integral de toda la aplicación.
- La revisión visual responsive, de accesibilidad y de estados vacíos debe completarse sobre la versión a entregar.

El estado del README debe mantenerse alineado con los PR integrados y el tablero del equipo.