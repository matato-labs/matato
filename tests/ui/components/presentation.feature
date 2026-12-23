@dom
Feature: Conversation file previews
  Scenario: A reply includes a screenshot and a prototype
    When the agent replies with a screenshot and an HTML presentation
    Then the screenshot appears inline with a download link
    And the prototype only runs after I open its sandboxed preview

  Scenario: A reply links to media
    When the agent replies with an audio track and a video
    Then both media players have playback controls
