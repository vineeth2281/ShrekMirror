/* enumeration of animations in Array **/
const AnimationCSSIn = [
	// Attention seekers
	"bounce",
	"flash",
	"pulse",
	"rubberBand",
	"shakeX",
	"shakeY",
	"headShake",
	"swing",
	"tada",
	"wobble",
	"jello",
	"heartBeat",
	// Back entrances
	"backInDown",
	"backInLeft",
	"backInRight",
	"backInUp",
	// Bouncing entrances
	"bounceIn",
	"bounceInDown",
	"bounceInLeft",
	"bounceInRight",
	"bounceInUp",
	// Fading entrances
	"fadeIn",
	"fadeInDown",
	"fadeInDownBig",
	"fadeInLeft",
	"fadeInLeftBig",
	"fadeInRight",
	"fadeInRightBig",
	"fadeInUp",
	"fadeInUpBig",
	"fadeInTopLeft",
	"fadeInTopRight",
	"fadeInBottomLeft",
	"fadeInBottomRight",
	// Flippers
	"flip",
	"flipInX",
	"flipInY",
	// Lightspeed
	"lightSpeedInRight",
	"lightSpeedInLeft",
	// Rotating entrances
	"rotateIn",
	"rotateInDownLeft",
	"rotateInDownRight",
	"rotateInUpLeft",
	"rotateInUpRight",
	// Specials
	"jackInTheBox",
	"rollIn",
	// Zooming entrances
	"zoomIn",
	"zoomInDown",
	"zoomInLeft",
	"zoomInRight",
	"zoomInUp",
	// Sliding entrances
	"slideInDown",
	"slideInLeft",
	"slideInRight",
	"slideInUp"
];

const AnimationCSSOut = [
	// Back exits
	"backOutDown",
	"backOutLeft",
	"backOutRight",
	"backOutUp",
	// Bouncing exits
	"bounceOut",
	"bounceOutDown",
	"bounceOutLeft",
	"bounceOutRight",
	"bounceOutUp",
	// Fading exits
	"fadeOut",
	"fadeOutDown",
	"fadeOutDownBig",
	"fadeOutLeft",
	"fadeOutLeftBig",
	"fadeOutRight",
	"fadeOutRightBig",
	"fadeOutUp",
	"fadeOutUpBig",
	"fadeOutTopLeft",
	"fadeOutTopRight",
	"fadeOutBottomRight",
	"fadeOutBottomLeft",
	// Flippers
	"flipOutX",
	"flipOutY",
	// Lightspeed
	"lightSpeedOutRight",
	"lightSpeedOutLeft",
	// Rotating exits
	"rotateOut",
	"rotateOutDownLeft",
	"rotateOutDownRight",
	"rotateOutUpLeft",
	"rotateOutUpRight",
	// Specials
	"hinge",
	"rollOut",
	// Zooming exits
	"zoomOut",
	"zoomOutDown",
	"zoomOutLeft",
	"zoomOutRight",
	"zoomOutUp",
	// Sliding exits
	"slideOutDown",
	"slideOutLeft",
	"slideOutRight",
	"slideOutUp"
];

/**
 * Create an animation with Animate CSS
 * @param {string} [element] div element to animate.
 * @param {string} [animation] animation name.
 * @param {number} [animationTime] animation duration.
 */
function applyAnimationCSS(element, animation, animationTime) {
	const animationClassName = `animate__${animation}`;
	const domNode = document.getElementById(element);
	if (!domNode) {
		// don't execute animate: we don't find div
		Log.warn("applyAnimationCSS: node not found for", element);
		return;
	}
	domNode.style.setProperty("--animate-duration", `${animationTime}s`);
	domNode.classList.add("animate__animated", animationClassName);
}

/**
 * Remove an animation with Animate CSS
 * @param {string} [element] div element to animate.
 * @param {string} [animation] animation name.
 */
function removeAnimationCSS(element, animation) {
	const animationClassName = `animate__${animation}`;
	const domNode = document.getElementById(element);
	if (!domNode) {
		// don't execute animate: we don't find div
		Log.warn("removeAnimationCSS: node not found for", element);
		return;
	}
	domNode.classList.remove("animate__animated", animationClassName);
	domNode.style.removeProperty("--animate-duration");
}
if (typeof window === "undefined") module.exports = { AnimationCSSIn, AnimationCSSOut };

