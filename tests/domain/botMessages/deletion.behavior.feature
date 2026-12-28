@behavior @backend
Feature: Deletion

  Scenario Outline: I delete the delegation <case> and restart
    When I delete the delegation "<case>" and restart
    Then the message tree stays cancelled and hidden after restart

    Examples:
      | case      |
      | sender    |
      | recipient |
