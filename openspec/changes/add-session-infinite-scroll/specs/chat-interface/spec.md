# Spec Delta

## ADDED Requirements

### Requirement: Carga progresiva del listado de partidas

El listado de partidas SHALL cargarse por páginas: el panel MUST solicitar un número limitado de partidas por defecto y, al desplazarse el usuario cerca del final del listado, MUST solicitar la página siguiente mostrando un indicador de carga asíncrono. El indicador MUST desaparecer al completarse la carga y las peticiones MUST detenerse cuando ya no queden partidas por cargar.

#### Scenario: Primera página

- **WHEN** el usuario abre el panel lateral con más partidas que el tamaño de página
- **THEN** el listado muestra inicialmente solo la primera página

#### Scenario: El scroll carga más partidas

- **WHEN** el usuario se desplaza cerca del final del listado
- **THEN** aparece el indicador «Cargando más...» y las partidas de la página siguiente se añaden al listado

#### Scenario: Fin del listado

- **WHEN** se ha cargado la última página de partidas
- **THEN** no se realiza ninguna petición más y el indicador desaparece

#### Scenario: Fallo al cargar una página

- **WHEN** la petición de la página siguiente falla
- **THEN** se informa con el error genérico y el siguiente scroll vuelve a intentarlo

#### Scenario: Las subsecciones reagrupan lo cargado

- **WHEN** se añaden partidas de una página siguiente al listado
- **THEN** las subsecciones se reagrupan incluyendo las partidas recién cargadas
