@dom
Feature: Bot thinking levels
  Scenario: A Pi override inherits the Codex workspace model
    Given I edit a Pi bot in a workspace whose Codex model supports only high thinking
    Then the bot offers only project default and high thinking
    When I choose low thinking on another bot model and return to project default
    Then the bot offers only project default and high thinking
