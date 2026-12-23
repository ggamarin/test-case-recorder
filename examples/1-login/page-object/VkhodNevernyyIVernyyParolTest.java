import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.util.Objects;

// Скрытые при записи значения передайте через переменные окружения: TEST_PASSWORD, TEST_PASSWORD_2
class VkhodNevernyyIVernyyParolTest {

    @Test
    @DisplayName("Вход: неверный и верный пароль")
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
        mainPage.errShouldContainText("Неверный пароль");

        // 5. Ввести значение в поле «Пароль» (в записи скрыто)
        mainPage.enterPassword(secret("TEST_PASSWORD_2"));

        // 6. Нажать кнопку «Войти»
        mainPage.clickVoyti();
        shopPage.shouldBeOpened();
    }

    private static String secret(String name) {
        return Objects.requireNonNull(System.getenv(name), "Задайте переменную окружения " + name);
    }
}
