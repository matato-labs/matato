@codexRuntime
Feature: Codex turn delivery
  Background:
    Given a Codex runtime with a local app-server

  Scenario: Abort while waiting for the start response
    When I abort a Codex prompt immediately
    Then Codex interrupts the requested turn

  Scenario: A late completion cannot settle the next turn
    When Codex reports a terminal error and repeats its completion during the next start
    Then each Codex turn settles with its own redacted diagnostic

  Scenario Outline: Lost acknowledgement leaves delivery uncertain
    When the Codex start request encounters <failure>
    Then the Codex worker exits without settling the turn

    Examples:
      | failure |
      | timeout |
      | exit    |

  Scenario: Explicit rejection is definitive
    When Codex refuses a start request
    Then the Codex runtime returns a redacted rejection and remains usable

  Scenario: Changing the model applies to future turns
    When I change the model before interrupting an active Codex turn
    Then the interrupted answer retains the original Codex model

  Scenario: A model ID alone cannot select a model from another provider
    When I request a listed Codex model under a different provider
    Then Codex rejects the selection and keeps the original model
