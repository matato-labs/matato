@behavior @dom @interaction
Feature: Browser focus

  Scenario Outline: browser discovery opens fullscreen at <case> pixels
    When browser discovery opens fullscreen at "<case>" pixels
    Then focus leaves the hidden composer

    Examples:
      | case |
      | 899  |
      | 900  |

  Scenario: Ignores discovery received while hidden and permits discovery again in the foreground
    When the app returns from the background during discovery
    Then Matato ignores discovery received while hidden and permits discovery again in the foreground
