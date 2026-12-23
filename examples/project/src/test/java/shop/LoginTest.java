package shop;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import shop.pages.LoginPage;
import shop.pages.ShopPage;

class LoginTest {

    private final LoginPage loginPage = new LoginPage();
    private final ShopPage shopPage = new ShopPage();

    @Test
    @DisplayName("Вход: неверный и верный пароль")
    void wrongThenCorrectPassword() {
        loginPage.openPage()
                .shouldBeOpened()
                .enterEmail(TestUser.EMAIL)
                .enterPassword("wrong") // неверный пароль не секрет, переменная TEST_PASSWORD_2 больше не нужна
                .clickLogin()
                .errorShouldContainText("Неверный пароль")
                .enterPassword(TestUser.password())
                .clickLogin();
        shopPage.shouldBeOpened();
    }
}
