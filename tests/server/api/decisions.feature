Feature: Request a decision from a provider

  Scenario: The caller edits the options before delivery
    Given a choice between Bread and Apple
    When the caller changes Apple to Changed
    Then the decision still returns Apple

  Scenario: The caller cancels before delivery
    Given a choice between Bread and Apple
    When the caller cancels the decision
    Then the decision fails as cancelled

  @backend
  Scenario: Workspace defaults do not override the decision provider
    Given OpenAI is selected without a shared key
    Then a decision requires a key from Decisions settings
    When selecting decision provider "unsupported" returns 422
    And I disable the decision provider
    And I set the workspace timezone to UTC
    Then decisions still require a provider
    And selecting decision provider "openai" returns 204

  @decisionApi
  Scenario: Decisions use the current Voice key and protect upstream errors
    Given the decision API uses a shared Voice key
    When I submit duplicate options with different spacing
    Then the API rejects them before reading the key
    When the provider chooses option 1
    Then the API returns Apple without caching and uses the Voice key
    When I replace the shared key
    And the provider chooses option 9
    Then the API rejects the choice after using the replacement key
    When the provider fails with a private error
    Then the API hides the private error
