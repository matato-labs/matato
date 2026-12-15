Feature: Desktop workspace windows
  Scenario: Only web links open in the external browser
    Given the desktop window displays the Office workspace
    When the workspace opens HTTPS, HTTP and file links in new windows
    Then the desktop denies all three new windows
    And only the web links open in the browser without a prompt
    And the desktop window still targets Office

  Scenario: Microphone consent applies only to the active workspace
    Given the desktop window displays the Office workspace
    When a subframe, a camera and another origin request microphone access
    Then the desktop denies all three requests without prompting
    And Office has no microphone permission
    When I allow microphone access for the Office main frame
    Then Office can use the microphone but not the camera
    When I load the Other workspace in the same window
    Then neither Office nor Other has microphone permission
    When I decline the microphone request from Other
    Then the desktop denies the new microphone request

  Scenario: A failed switch recovers to Local and a direct retry saves Office
    Given the desktop starts on Local with Office available to select
    When I switch to Office while its server is unavailable
    Then the desktop reports the failure and opens Local connection settings
    And Local remains the saved workspace
    When I retry the Office switch directly
    Then the desktop loads and saves Office without prompting

  Scenario Outline: Recovery without the renderer requires an exact fresh shortcut
    Given the desktop window displays the Maintenance workspace
    When the desktop receives "<input>" as recovery input
    Then the desktop <action> the recovery shortcut

    Examples:
      | input                    | action  |
      | an auto-repeat           | ignores |
      | a key release            | ignores |
      | Ctrl+L                   | ignores |
      | Ctrl+Alt+Shift+L         | ignores |
      | Shift+L                  | ignores |
      | Ctrl+Cmd+Shift+L         | ignores |
      | Ctrl+Shift+K             | ignores |
      | Ctrl+Shift+L             | handles |
      | Cmd+Shift+l              | handles |
