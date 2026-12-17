<div align="center">
  <img src="../assets/icons/icon-192.png" width="104" height="104" alt="Tic Tac Random">

  # Tic Tac Random

  **Tres en raya, con un pequeño giro.**

  [English](../../README.md) · [Русский](README.ru.md) · [한국어](README.ko.md) · [Español](README.es.md)

  [![Jugar](https://img.shields.io/badge/Jugar-GitHub%20Pages-23786b?style=for-the-badge)](https://den9911.github.io/tic-tac-toe-random/)
  [![CI](https://github.com/den9911/tic-tac-toe-random/actions/workflows/pages.yml/badge.svg)](https://github.com/den9911/tic-tac-toe-random/actions/workflows/pages.yml)
  [![MIT](https://img.shields.io/badge/License-MIT-c9513e)](../../LICENSE)

  ![JavaScript](https://img.shields.io/badge/JavaScript-F7DF1E?logo=javascript&logoColor=222)
  ![PWA](https://img.shields.io/badge/PWA-23786b?logo=pwa&logoColor=white)
</div>

![Tic Tac Random en el ordenador](images/desktop-en-light.png)

*Captura de la versión anterior; la nueva añade español y controles mejorados.*

## Juega a tu manera

Juega contra el ordenador, comparte el dispositivo con un amigo o resuelve el reto diario. Elige entre inglés (predeterminado), ruso, coreano y español, y entre los temas claro, oscuro y del sistema.

| Modo | Descripción |
| --- | --- |
| Aleatorio | Elige una de las cuatro reglas antes de cada ronda, sin repetir la anterior. |
| Clásico | Tres fichas en línea para ganar. |
| Reto diario | Encuentra la única primera jugada ganadora de la posición del día (UTC). La colección es finita y puede repetirse. |

### Las cuatro reglas

| Regla | Cómo funciona |
| --- | --- |
| Tres en raya | Una línea horizontal, vertical o diagonal gana. |
| Esquina bloqueada | Una esquina queda fuera de juego. |
| Tres es perder | Si completas tu propia línea, pierdes. |
| En órbita | Si no hay victoria inmediata, después de O el borde gira una casilla en sentido horario. Dos líneas simultáneas empatan; el centro no se mueve. |

Tres niveles de ordenador: aleatorio, táctico y búsqueda completa. Puedes jugar con X u O. Usa las flechas, Intro, Espacio o las teclas 1–9. Deshacer y las pistas cuentan como ayuda en un reto diario.

## Instalar y jugar sin conexión

Abre [el sitio web](https://den9911.github.io/tic-tac-toe-random/), espera a que indique «Listo sin conexión» y selecciona **Instalar juego**. En iPhone y iPad usa Compartir → Añadir a pantalla de inicio. En Safari para Mac, Añadir al Dock.

También puedes descargar el repositorio completo y abrir `index.html` junto a la carpeta `src`: no necesitas servidor ni instalar dependencias. La instalación PWA requiere HTTPS o localhost.

Cada actualización verifica los hashes SHA-256 de los recursos antes de aceptarlos. Si falla una descarga, se conserva la última versión completa. No se recarga una ronda activa con jugadas.

## Tu progreso

La ronda, los ajustes, los resultados y el historial se conservan en este navegador. Exporta una copia JSON para trasladar los resultados a otro navegador. La copia no contiene la partida actual ni los ajustes. Borrar los datos del navegador elimina el progreso local.

## Desarrollo

El juego usa HTML, CSS, JavaScript sin dependencias de ejecución, Web Audio, almacenamiento local, Service Worker y Web App Manifest.

```sh
node src/pwa/build.mjs
node src/pwa/build.mjs --check
node --test src/tests/*.test.mjs

npm ci --prefix src/tests/browser
npx --prefix src/tests/browser playwright install chromium
npm test --prefix src/tests/browser
```

[Arquitectura](architecture.md) · [Plan de desarrollo](roadmap.md) · [Publicación](../../README.md#publish)

## Licencia

[MIT](../../LICENSE) · Copyright © 2026 d9911.
