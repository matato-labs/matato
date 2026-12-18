@dom
Feature: Manage the decision provider in Settings

  Scenario: Decisions share the Voice key without displaying it
    Given Voice has a saved OpenAI key
    When I open Decisions in Settings
    Then I can replace the key but cannot read it
    When I turn off the decision provider
    Then Settings clears the provider and hides the key field
