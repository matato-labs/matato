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

  Scenario: Switch to another machine
    When I select the office server and try switching again while it connects
    Then the selector closes with focus restored and the office server selected

  Scenario: Reopen the selector during a connection
    When I open the machine list during a pending connection
    Then all machine choices are disabled

  Scenario: Retry machine discovery
    When I retry a failed workspace list request
    Then the local machine appears and the error clears after one retry
