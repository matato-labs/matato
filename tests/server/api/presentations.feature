@backend
Feature: Presenting work in chat
  Background:
    Given a Pi worker with a live MCP bridge credential

  Scenario: Presenting a workspace prototype
    When the agent presents an HTML file and then changes the original
    Then the presented HTML keeps its original contents in a script sandbox
    And the HTML download is an attachment

  Scenario: Files outside the workspace stay private
    When the agent presents a symlink to a file outside the workspace
    Then the presentation fails without returning a link

  Scenario: Extensionless files are download only
    When the agent presents a nested file named "html"
    Then the presentation is served as a binary attachment

  Scenario: Seeking in media
    When the agent presents a video file
    Then a video player can request a byte range of the presentation
