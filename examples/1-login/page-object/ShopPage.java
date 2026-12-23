import static com.codeborne.selenide.Selenide.*;
import static com.codeborne.selenide.WebDriverConditions.urlStartingWith;

// Страница http://localhost:4173/shop.html
public class ShopPage {

    public ShopPage shouldBeOpened() {
        webdriver().shouldHave(urlStartingWith("http://localhost:4173/shop.html"));
        return this;
    }
}
