@screenshot
Feature: Presenting the session browser
  Scenario: The agent shares a fresh screenshot
    When the agent presents the current browser viewport
    Then the screenshot link points to a copy of the captured JPEG
