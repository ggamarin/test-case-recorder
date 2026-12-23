import com.codeborne.selenide.SelenideElement;

import static com.codeborne.selenide.Condition.exactText;
import static com.codeborne.selenide.Condition.visible;
import static com.codeborne.selenide.Selenide.*;
import static com.codeborne.selenide.WebDriverConditions.urlStartingWith;

// Страница http://localhost:4173/shop.html
public class ShopPage {

    private final SelenideElement citySelect = $("select[name='city']");
    private final SelenideElement vKorzinuKofeButton = $x("//li[contains(normalize-space(),'Кофе')]//button[normalize-space()='В корзину']");
    private final SelenideElement totalElement = $("#total");
    private final SelenideElement openCartButton = $("[data-qa='open-cart']");
    private final SelenideElement dlgDialog = $("#dlg");
    private final SelenideElement closeButton = $("#close");

    public ShopPage shouldBeOpened() {
        webdriver().shouldHave(urlStartingWith("http://localhost:4173/shop.html"));
        return this;
    }

    public ShopPage selectCity(String value) {
        citySelect.selectOption(value);
        return this;
    }

    public ShopPage clickVKorzinuKofe() {
        vKorzinuKofeButton.click();
        return this;
    }

    public ShopPage totalShouldHaveText(String text) {
        totalElement.shouldHave(exactText(text));
        return this;
    }

    public ShopPage clickOpenCart() {
        openCartButton.click();
        return this;
    }

    public ShopPage dlgDialogShouldBeVisible() {
        dlgDialog.shouldBe(visible);
        return this;
    }

    public ShopPage clickClose() {
        closeButton.click();
        return this;
    }
}
