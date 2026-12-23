package shop.pages;

import com.codeborne.selenide.SelenideElement;

import static com.codeborne.selenide.Condition.text;
import static com.codeborne.selenide.Configuration.baseUrl;
import static com.codeborne.selenide.Selenide.*;
import static com.codeborne.selenide.WebDriverConditions.url;

// Было MainPage: рекордер назвал класс по адресу «/»
public class LoginPage {

    private final SelenideElement emailField = $("#email");
    private final SelenideElement passwordField = $("input[name='password']");
    private final SelenideElement loginButton = $x("//button[normalize-space()='Войти']");
    private final SelenideElement errorMessage = $("#err");

    public LoginPage openPage() {
        open("/");
        return this;
    }

    public LoginPage shouldBeOpened() {
        webdriver().shouldHave(url(baseUrl + "/"));
        return this;
    }

    public LoginPage enterEmail(String value) {
        emailField.setValue(value);
        return this;
    }

    public LoginPage enterPassword(String value) {
        passwordField.setValue(value);
        return this;
    }

    // Было clickVoyti
    public LoginPage clickLogin() {
        loginButton.click();
        return this;
    }

    // Было errShouldContainText. Этого метода нет во второй записи: при объединении его легко потерять
    public LoginPage errorShouldContainText(String text) {
        errorMessage.shouldHave(text(text));
        return this;
    }
}
