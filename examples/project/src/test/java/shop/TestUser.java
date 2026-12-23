package shop;

import java.util.Objects;

// Метод secret() был в каждом записанном тесте, теперь он один
final class TestUser {

    static final String EMAIL = System.getenv().getOrDefault("TEST_EMAIL", "user@example.com");

    private TestUser() {
    }

    static String password() {
        return Objects.requireNonNull(System.getenv("TEST_PASSWORD"), "Задайте переменную окружения TEST_PASSWORD");
    }
}
