# Spec Delta

## MODIFIED Requirements

### Requirement: Clave por defecto en overrides de conexión

La clave de API por defecto del despliegue SHALL usarse como clave efectiva solo si el usuario no ha sobrescrito ni el proveedor ni la URL de la API. El proveedor `openai` SHALL poder usarse sin clave: si el usuario sobrescribe la conexión y no tiene clave propia, la configuración efectiva es válida sin clave y el guardado se acepta; el proveedor MUST realizar las llamadas sin credenciales. La clave del despliegue MUST NOT aplicarse a endpoints elegidos por el usuario.

#### Scenario: Override solo de modelo

- **WHEN** un usuario sobrescribe únicamente el nombre del modelo con proveedor efectivo `openai`
- **THEN** la clave por defecto del despliegue sigue siendo la efectiva y el guardado se acepta

#### Scenario: URL propia sin clave

- **WHEN** un usuario sobrescribe la URL de la API con proveedor efectivo `openai` y no tiene clave guardada
- **THEN** el guardado se acepta, el LLM del usuario queda activo sin clave y sus llamadas se realizan sin credenciales, sin usar la clave del despliegue
