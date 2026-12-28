@behavior @backend
Feature: Bot message delivery

  Scenario: Nested delegation reports through its parent and rejects messages back to an ancestor
    When a recipient delegates again and contacts an ancestor
    Then nested delegation reports through its parent and rejects messages back to an ancestor

  Scenario Outline: a delegated recipient <case>
    When a delegated recipient "<case>"
    Then the sender sees a failure without duplicate work

    Examples:
      | case               |
      | rejects execution  |
      | exits unexpectedly |
