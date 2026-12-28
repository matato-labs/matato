@behavior
Feature: CLI lifecycle and argument handling

  @isolated
  Scenario Outline: I ask the CLI for usage with <case>
    When I ask the CLI for usage with "<case>"
    Then the CLI prints usage without starting the backend

    Examples:
      | case         |
      | no arguments |
      | --help       |
      | -h           |
      | help         |

  @isolated
  Scenario Outline: I start the CLI with invalid arguments <case>
    When I start the CLI with invalid arguments "<case>"
    Then the CLI rejects the arguments

    Examples:
      | case              |
      | invalid           |
      | backend --invalid |
      | backend extra     |

  @backend
  Scenario: CLI shutdown closes the listener and terminates an active Pi worker
    When I stop the CLI during a held turn
    Then CLI shutdown closes the listener and terminates an active Pi worker

  @backend
  Scenario: A forced CLI exit reports failure and removes an unowned test bed
    When I forcibly terminate the backend process
    Then a forced CLI exit reports failure and removes an unowned test bed
