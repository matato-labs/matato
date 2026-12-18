@dom
Feature: Match the browser viewport to the panel

  Background:
    Given a browser ready to admit the trip viewer

  Scenario: Only the latest resize survives socket backpressure
    When the busy viewer receives two sizes before the first frame
    Then no resize is sent during the first second
    When the browser socket drains
    Then only the 1200 by 800 resize is sent

  Scenario: A wide page maps clicks to page coordinates
    When the panel measures 1440 by 810
    Then the viewer requests those dimensions before the first image
    When I click the scaled image at 500 by 210
    Then the page receives a pointer at 1080 by 405
