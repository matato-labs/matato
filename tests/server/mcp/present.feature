@present
Feature: Sharing files and screenshots
  @screenshot
  Scenario: The agent shares a fresh screenshot
    When the agent presents the current browser viewport
    Then the screenshot link points to a copy of the captured JPEG

  @screenshot
  Scenario: The browser returns an empty screenshot
    Given the browser captures no image bytes
    When the agent presents the current browser viewport
    Then nothing is saved and the agent receives "Browser screenshot unavailable."

  Scenario: A missing input produces actionable guidance
    When the agent presents a missing workspace file
    Then nothing is saved and the agent receives "Choose a regular file inside the workspace up to 32 MiB."

  Scenario: Concurrent presentations enforce the 32 MiB limit independently
    When the agent shares same-name files of 32 MiB and one byte more concurrently
    Then only the file exactly at the limit is shared
