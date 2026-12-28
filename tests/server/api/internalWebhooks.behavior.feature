@behavior @backend
Feature: Internal webhooks

  Scenario: Pi manages its own webhook lifecycle and token responses forbid caching
    When a Pi session manages its webhook
    Then Pi manages its own webhook lifecycle and token responses forbid caching

  Scenario: A recipient Pi worker cannot inspect or mutate another bot’s webhooks
    When another bot attempts webhook management
    Then a recipient Pi worker cannot inspect or mutate another bot’s webhooks
