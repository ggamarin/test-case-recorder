package shop.pages;

import com.codeborne.selenide.SelenideElement;

import static com.codeborne.selenide.Condition.exactText;
import static com.codeborne.selenide.Condition.visible;
import static com.codeborne.selenide.Configuration.baseUrl;
import static com.codeborne.selenide.Selenide.*;
import static com.codeborne.selenide.WebDriverConditions.urlStartingWith;

public class ShopPage {

    private final SelenideElement citySelect = $("select[name='city']");
    private final SelenideElement total = $("#total");
    private final SelenideElement cartButton = $("[data-qa='open-cart']");
    private final SelenideElement cartDialog = $("#dlg");
    private final SelenideElement closeCartButton = $("#close");

    // Было поле vKorzinuKofeButton: теперь локатор подходит для любого товара
    private SelenideElement addButton(String product) {
        return $x("//li[contains(normalize-space(),'" + product + "')]//button[normalize-space()='В корзину']");
    }

    public ShopPage shouldBeOpened() {
        webdriver().shouldHave(urlStartingWith(baseUrl + "/shop.html"));
        return this;
    }

    public ShopPage selectCity(String value) {
        citySelect.selectOption(value);
        return this;
    }

    // Было clickVKorzinuKofe
    public ShopPage addToCart(String product) {
        addButton(product).click();
        return this;
    }

    public ShopPage totalShouldHaveText(String text) {
        total.shouldHave(exactText(text));
        return this;
    }

    public ShopPage openCart() {
        cartButton.click();
        return this;
    }

    public ShopPage cartShouldBeVisible() {
        cartDialog.shouldBe(visible);
        return this;
    }

    public ShopPage closeCart() {
        closeCartButton.click();
        return this;
    }
}
