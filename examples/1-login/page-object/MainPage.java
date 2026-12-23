import com.codeborne.selenide.SelenideElement;

import static com.codeborne.selenide.Condition.text;
import static com.codeborne.selenide.Selenide.*;
import static com.codeborne.selenide.WebDriverConditions.url;

// Страница http://localhost:4173
public class MainPage {

    private final SelenideElement emailField = $("#email");
    private final SelenideElement passwordField = $("input[name='password']");
    private final SelenideElement voytiButton = $x("//button[normalize-space()='Войти']");
    private final SelenideElement errElement = $("#err");

    public MainPage openPage() {
        open("http://localhost:4173/");
        return this;
    }

    public MainPage shouldBeOpened() {
        webdriver().shouldHave(url("http://localhost:4173/"));
        return this;
    }

    public MainPage enterEmail(String value) {
        emailField.setValue(value);
        return this;
    }

    public MainPage enterPassword(String value) {
        passwordField.setValue(value);
        return this;
    }

    public MainPage clickVoyti() {
        voytiButton.click();
        return this;
    }

    public MainPage errShouldContainText(String text) {
        errElement.shouldHave(text(text));
        return this;
    }
}
