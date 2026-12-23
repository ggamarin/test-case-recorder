# Примеры

Две записи одного демо-магазина и проект, который из них получился. Что и зачем правилось, написано в [памятке](../docs/by-hand.md).

| Папка | Что внутри |
| --- | --- |
| [`1-login`](1-login) | Вход с неверным и верным паролем: [тест-кейс](1-login/test-case.md) и [автотест](1-login/page-object) |
| [`2-cart`](2-cart) | Кофе в корзину: [тест-кейс](2-cart/test-case.md) и [автотест](2-cart/page-object) |
| [`project`](project) | Готовый проект на Maven: классы объединены, имена исправлены, добавлен тест про чай |

В первых двух папках всё ровно так, как сохранил рекордер (формат «Selenide + Page Object»), ничего не исправлено.

## Как запустить

Нужны Node.js, JDK 17+, Maven и Chrome. Из корня репозитория запустите демо-магазин:

```bash
npm run demo
```

В другом терминале, в папке `examples/project`, запустите тесты. Для Linux и macOS:

```bash
TEST_PASSWORD=super-secret-1 mvn test
```

Для Windows (PowerShell):

```powershell
$env:TEST_PASSWORD = "super-secret-1"; mvn test
```

Пароль здесь учебный, он подходит только к демо-магазину.
