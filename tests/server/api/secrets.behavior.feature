@behavior @channel
Feature: Secrets

  Scenario: Secret creation refuses accidental replacement and retains explicit changes across restarts
    When I create and replace secrets across restarts
    Then secret creation refuses accidental replacement and retains explicit changes across restarts

  Scenario: Exact Unicode, slash, and dot-only names remain distinct through API, Pi, and restart
    When I access unusual secret names through Pi and HTTP
    Then exact Unicode, slash, and dot-only names remain distinct through API, Pi, and restart

  Scenario: Only an authenticated matching Pi session reads values; public surfaces remain redacted
    When a Pi session reads a credential from matching and foreign sessions
    Then only an authenticated matching Pi session reads values; public surfaces remain redacted

  Scenario: Native keyring failures return static errors without fallback, mutation, or leaked exceptions
    When the native keyring fails during credential operations
    Then native keyring failures return static errors without fallback, mutation, or leaked exceptions
