import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.util.Objects;

// Скрытые при записи значения передайте через переменные окружения: TEST_PASSWORD
class KorzinaKofeTest {

    @Test
    @DisplayName("Корзина: кофе")
    void scenario() {
        MainPage mainPage = new MainPage();
        ShopPage shopPage = new ShopPage();

        // 1. Открыть страницу http://localhost:4173/
        mainPage.openPage();
        mainPage.shouldBeOpened();

        // 2. Ввести «user@example.com» в поле «Email»
        mainPage.enterEmail(System.getenv().getOrDefault("TEST_EMAIL", "user@example.com"));

        // 3. Ввести значение в поле «Пароль» (в записи скрыто)
        mainPage.enterPassword(secret("TEST_PASSWORD"));

        // 4. Нажать кнопку «Войти»
        mainPage.clickVoyti();
        shopPage.shouldBeOpened();

        // 5. Выбрать «София» в списке «Город»
        shopPage.selectCity("София");

        // 6. Нажать кнопку «В корзину» в строке «Кофе»
        shopPage.clickVKorzinuKofe();
        shopPage.totalShouldHaveText("Итого: 200 ₽");

        // 7. Нажать кнопку «Корзина»
        shopPage.clickOpenCart();
        shopPage.dlgDialogShouldBeVisible();

        // 8. Нажать кнопку «Закрыть»
        shopPage.clickClose();
    }

    private static String secret(String name) {
        return Objects.requireNonNull(System.getenv(name), "Задайте переменную окружения " + name);
    }
}
