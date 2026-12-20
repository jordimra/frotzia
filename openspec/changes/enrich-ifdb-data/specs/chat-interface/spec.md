# Spec Delta

## ADDED Requirements

### Requirement: Datos enriquecidos de IFDB en la lista y la ficha

Las filas de resultados de la búsqueda de IFDB MUST incluir el año y la valoración del juego cuando IFDB los declare. La ficha MUST presentar los metadatos disponibles del juego —descripción como texto plano sin etiquetas HTML, serie, año, género, idioma, etiquetas, valoración con su número de valoraciones y portada— ocultando los no declarados. Las reseñas quedan excluidas: no forman parte del contrato JSON de IFDB.

#### Scenario: Fila con año y valoración

- **WHEN** los resultados de la búsqueda declaran el año de publicación y la valoración de un juego
- **THEN** la fila los muestra junto al título, el autor y el sistema; si un dato no está declarado, la fila no muestra nada en su lugar

#### Scenario: Ficha enriquecida

- **WHEN** el usuario abre la ficha de un juego de IFDB
- **THEN** la ficha muestra la descripción, la serie, el año, el género, el idioma, las etiquetas, la valoración con su número de valoraciones y la portada cuando IFDB los declare, y oculta cada dato no declarado

#### Scenario: Descripción como texto plano

- **WHEN** la descripción declarada por IFDB contiene etiquetas HTML (por ejemplo saltos de línea)
- **THEN** la ficha la muestra como texto plano con sus saltos de párrafo y sin etiquetas visibles
