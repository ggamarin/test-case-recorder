package shop;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import shop.pages.LoginPage;
import shop.pages.ShopPage;

class CartTest {

    private final LoginPage loginPage = new LoginPage();
    private final ShopPage shopPage = new ShopPage();

    // Шаги 1–4 записи: вход это подготовка, а не сам сценарий
    @BeforeEach
    void login() {
        loginPage.openPage()
                .enterEmail(TestUser.EMAIL)
                .enterPassword(TestUser.password())
                .clickLogin();
        shopPage.shouldBeOpened();
    }

    @Test
    @DisplayName("Корзина: кофе")
    void coffee() {
        shopPage.selectCity("София")
                .addToCart("Кофе")
                .totalShouldHaveText("Итого: 200 ₽")
                .openCart()
                .cartShouldBeVisible()
                .closeCart();
    }

    // Записывать не пришлось: метод уже умеет любой товар
    @Test
    @DisplayName("Корзина: чай")
    void tea() {
        shopPage.addToCart("Чай")
                .totalShouldHaveText("Итого: 100 ₽");
    }
}
