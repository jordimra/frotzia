# Spec Delta

## ADDED Requirements

### Requirement: Curaduría de descripciones desde administración

El sistema SHALL ofrecer un endpoint de administración para fijar o quitar la descripción de un juego del catálogo. El valor SHALL persistirse en la entrada de ese juego en `catalog.json` del directorio de historias, conservando el resto del manifiesto y de la entrada, y SHALL surtir efecto en el catálogo vivo sin reiniciar el servidor. Un valor vacío MUST dejar el juego sin descripción declarada.

#### Scenario: Fijar la descripción de un juego

- **WHEN** un administrador fija la descripción de un juego con entrada en `catalog.json`
- **THEN** la entrada del manifiesto queda con esa descripción, el resto del manifiesto no se modifica y el listado la expone de inmediato

#### Scenario: Fijar la descripción de un juego sin entrada en el manifiesto

- **WHEN** un administrador fija la descripción de un juego cuya historia no tenía entrada en `catalog.json`
- **THEN** se crea una entrada para su fichero con la descripción y el resto del manifiesto no se modifica

#### Scenario: Quitar la descripción

- **WHEN** un administrador fija la descripción de un juego a vacío
- **THEN** el manifiesto deja de declarar descripción para ese juego y el listado deja de exponerla

#### Scenario: Descripción demasiado larga

- **WHEN** un administrador envía una descripción que excede el máximo admitido
- **THEN** el sistema responde 400 y conserva la descripción anterior

#### Scenario: Juego desconocido o sin permiso

- **WHEN** la petición apunta a un `gameId` que no existe en el catálogo o la emite un usuario que no es administrador
- **THEN** el sistema responde 404 o 403 respectivamente sin modificar el manifiesto

#### Scenario: Manifiesto no escribible

- **WHEN** el directorio de historias no permite escribir el manifiesto
- **THEN** el sistema responde un error explícito y el manifiesto no se modifica
