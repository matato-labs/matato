@behavior @dom @interaction
Feature: Workspace navigation

  Scenario: Switches and closes bot tabs without offering controls to create tabs
    When I switch and close bot tabs
    Then Matato switches and closes bot tabs without offering controls to create tabs

  Scenario: Keeps bot mentions reachable while the mobile keyboard shrinks the visible viewport
    When the mobile keyboard reduces the viewport
    Then Matato keeps bot mentions reachable while the mobile keyboard shrinks the visible viewport

  Scenario: Offers bot mentions on narrow screens without VisualViewport
    When I enter a mention without VisualViewport
    Then Matato offers bot mentions on narrow screens without VisualViewport

  Scenario: Opens the current browser once without replacing the draft, transcript, focus, or selected conversation
    When I open the current browser from a draft
    Then Matato opens the current browser once without replacing the draft, transcript, focus, or selected conversation

  Scenario: Leaves chat links outside the shared browser
    When I follow an ordinary chat link
    Then Matato leaves chat links outside the shared browser

  Scenario: Shows a background browser without opening a viewer or disturbing the current draft
    When the workspace discovers a background browser
    Then Matato shows a background browser without opening a viewer or disturbing the current draft

  Scenario: Keeps separate Browser and Details widths and returns focus on Escape
    When I resize Browser and Details and press Escape
    Then Matato keeps separate Browser and Details widths and returns focus on Escape

  Scenario Outline: I expand Browser at a width of <case> pixels
    When I expand Browser at a width of "<case>" pixels
    Then Browser expands and returns focus without changing Details width

    Examples:
      | case |
      | 899  |
      | 900  |

  Scenario: Sends Escape to the shared page without closing Browser and returns focus when Escape closes the panel
    When I press Escape inside the shared page and then the panel
    Then Matato sends Escape to the shared page without closing Browser and returns focus when Escape closes the panel

  Scenario: Toggle bot details on desktop
    When I close and reopen bot details with a reduced desktop viewport
    Then the bot details panel and its toggle are expanded

  Scenario: Send a mention after switching bots
    When I switch bots by keyboard and submit a message with a selected mention
    Then the new chat receives the completed message with the quoted bot name
