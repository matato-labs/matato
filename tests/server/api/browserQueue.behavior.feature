@behavior @isolated
Feature: Browser queue

  Scenario: Opens and closes tabs alongside the bot tab without affecting a different runtime
    When I open and close shared browser tabs
    Then Matato opens and closes tabs alongside the bot tab without affecting a different runtime

  Scenario Outline: the shared browser fails during <case>
    When the shared browser fails during "<case>"
    Then the browser reports a safe error without opening the link

    Examples:
      | case                 |
      | sandbox verification |
      | unexpected failure   |

  Scenario: Queue overflow closes the viewer before a delayed close handshake and never executes unstarted input
    When a viewer fills the queue during a delayed close
    Then queue overflow closes the viewer before a delayed close handshake and never executes unstarted input
