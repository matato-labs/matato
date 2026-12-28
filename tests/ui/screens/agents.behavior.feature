@behavior @dom @interaction
Feature: Bot editor

  Scenario: Creates a bot from the workspace modal with its selected avatar and preserves failed input
    When I create a bot and correct a failed save
    Then Matato creates a bot from the workspace modal with its selected avatar and preserves failed input

  Scenario Outline: I cancel creation from route <case>
    When I cancel creation from route "<case>"
    Then creation opens with the cancelled draft intact

    Examples:
      | case           |
      | /              |
      | /agents/new    |
      | /agents/1/edit |

  Scenario: Keeps background details open when Escape cannot dismiss a pending bot save
    When I press Escape during a pending bot save
    Then Matato keeps background details open when Escape cannot dismiss a pending bot save

  Scenario: Keeps creation open when the workspace catalog arrives, then resumes the conversation on cancel
    When the catalog arrives during bot creation
    Then Matato keeps creation open when the workspace catalog arrives, then resumes the conversation on cancel

  Scenario Outline: a late bot save completes with the editor <case>
    When a late bot save completes with the editor "<case>"
    Then the workspace and draft survive completion

    Examples:
      | case     |
      | closed   |
      | callback |
      | reopened |
      | edited   |
