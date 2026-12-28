@behavior @dom @interaction
Feature: Workspace selector

  Scenario Outline: a computer connection is <case>
    When a computer connection is "<case>"
    Then the loaded computer is retained and keyboard focus recovers

    Examples:
      | case      |
      | rejected  |
      | reported  |
      | cancelled |

  Scenario Outline: focus leaves the selector during <case>
    When focus leaves the selector during "<case>"
    Then focus stays outside the selector

    Examples:
      | case                    |
      | success after dismissal |
      | success while open      |
      | failure after dismissal |
      | failure while open      |
