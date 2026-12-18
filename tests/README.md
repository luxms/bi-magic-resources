# Тесты проекта визуализаций

Здесь размещаются тесты вашего кода из `src`. Папка `tests` не входит в
webpack-сборку и не загружается на BI-сервер.

Команда `yarn test` по умолчанию использует `node:test`. При необходимости
замените её в `package.json` выбранным для проекта runner (например, Vitest или Jest с нужной обработкой TSX/React).
Для простого JavaScript можно использовать встроенный `node:test`:

```json
{
  "scripts": {
    "test": "node --test tests/*.test.js"
  }
}
```

Добавляйте эту команду вместе с реальными `tests/*.test.js`. Тесты могут
импортировать код из `../src/...`; настройка TypeScript, JSX, DOM и externals
зависит от выбранного runner и визуализации.

## Тесты инфраструктуры

Каталоги в `scripts/__tests__` повторяют структуру `scripts`. Например, тесты
`scripts/managers/ResourceManager.js` находятся в `scripts/__tests__/managers/ResourceManager.test.js`.
Если у модуля несколько наборов проверок, после его имени указывайте сценарий,
как в `start.resource-index.test.js`. Общую подготовку данных выносите в `*.fixture.js`.

Запустить один файл можно командой `node --test scripts/__tests__/managers/ResourceManager.test.js`.
Команда `yarn test:scripts` запускает все тесты инфраструктуры, а `yarn test` включает и тесты визуализаций.
